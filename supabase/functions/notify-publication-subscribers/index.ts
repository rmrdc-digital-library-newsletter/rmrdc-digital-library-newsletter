import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { escapeHtml } from '../_shared/email-content.ts';
import { sendTransactionalEmail } from '../_shared/netlify-email.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': (Deno.env.get('CORS_ALLOWED_ORIGINS') || 'http://localhost:5501,http://127.0.0.1:5501').split(',')[0].trim(),
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function normalizeSiteUrl(value: string | undefined) {
  return (value || '').replace(/\/$/, '');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const authHeader = req.headers.get('Authorization') || '';
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData?.user) {
      return new Response(JSON.stringify({ error: 'Not authenticated' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: profile, error: profileError } = await adminClient
      .from('profiles')
      .select('role')
      .eq('id', userData.user.id)
      .maybeSingle();

    if (profileError || !['admin', 'editor'].includes(profile?.role)) {
      return new Response(JSON.stringify({ error: 'Not authorized' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const publicationId = body.publication_id;
    const siteUrl = normalizeSiteUrl(body.site_url || Deno.env.get('SITE_URL'));
    if (!publicationId) throw new Error('publication_id is required.');

    const { data: publication, error: pubError } = await adminClient
      .from('publications')
      .select('id, title, authors, type, year, abstract, research_areas')
      .eq('id', publicationId)
      .single();
    if (pubError) throw pubError;

    const { data: subscribers, error: matchError } = await adminClient
      .rpc('get_matching_research_subscribers', { pub_id: publicationId });
    if (matchError) throw matchError;

    if (!subscribers?.length) {
      return new Response(JSON.stringify({ sent: 0, matched: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let sent = 0;
    const errors: Array<{ email: string; message: string }> = [];
    const viewUrl = siteUrl ? `${siteUrl}/viewer.html?id=${publication.id}` : '';

    for (const subscriber of subscribers) {
      const matchingAreas = (subscriber.research_areas || [])
        .filter((area: string) => (publication.research_areas || []).includes(area));
      const unsubscribeUrl = `${supabaseUrl}/functions/v1/cas-email-unsubscribe?token=${encodeURIComponent(String(subscriber.unsubscribe_token))}`;

      const html = `
        <div style="font-family:Arial,sans-serif;line-height:1.6;color:#153321">
          <h2 style="color:#0f5a2d;margin-bottom:8px">New RMRDC publication in your research area</h2>
          <p>Dear ${escapeHtml(subscriber.full_name || 'Researcher')},</p>
          <p>A new publication has been added to the RMRDC Digital Library that matches your research preferences.</p>
          <h3 style="margin-bottom:4px">${escapeHtml(publication.title)}</h3>
          <p><strong>Authors:</strong> ${escapeHtml(publication.authors || 'N/A')}<br>
          <strong>Type:</strong> ${escapeHtml(publication.type || 'Publication')}<br>
          <strong>Year:</strong> ${escapeHtml(publication.year || 'N/A')}<br>
          <strong>Matched area(s):</strong> ${escapeHtml(matchingAreas.join(', ') || 'Your selected research preferences')}</p>
          <p>${escapeHtml(publication.abstract || '')}</p>
          ${viewUrl ? `<p><a href="${escapeHtml(viewUrl)}" style="background:#0f5a2d;color:#ffffff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:bold">Open publication</a></p>` : ''}
          <p style="color:#5c6f63;font-size:13px">RMRDC Digital Library</p>
          <p style="color:#5c6f63;font-size:12px"><a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe from publication emails</a></p>
        </div>`;

      try {
        await sendTransactionalEmail({
          to: subscriber.email,
          subject: `New RMRDC publication: ${publication.title}`,
          html,
          headers: {
            'List-Unsubscribe': `<${unsubscribeUrl}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
          idempotencyKey: `cas-publication/${publication.id}/${subscriber.subscriber_id}/email`,
        });

        await adminClient.from('publication_notifications').upsert({
          publication_id: publication.id,
          subscriber_id: subscriber.subscriber_id,
          email: subscriber.email,
          status: 'sent',
          sent_at: new Date().toISOString(),
          error_message: null,
        }, { onConflict: 'publication_id,subscriber_id' });
        sent += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`Publication notification failed for ${subscriber.email}:`, err);
        errors.push({ email: subscriber.email, message: 'Notification could not be sent.' });
        await adminClient.from('publication_notifications').upsert({
          publication_id: publication.id,
          subscriber_id: subscriber.subscriber_id,
          email: subscriber.email,
          status: 'failed',
          error_message: message,
        }, { onConflict: 'publication_id,subscriber_id' });
      }
    }

    return new Response(JSON.stringify({ sent, matched: subscribers.length, errors }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Publication subscriber notification failed:', error);
    return new Response(JSON.stringify({ error: 'Publication notifications are temporarily unavailable.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
