import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!token || !supabaseUrl || !anonKey) {
    return json({ error: "Authentication required." }, 401);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) return json({ error: "Invalid or expired session." }, 401);

  let body: { fileId?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  if (!body.fileId) return json({ error: "Data room file ID is required." }, 400);

  const { data: file, error: fileError } = await userClient
    .from("data_room_files")
    .select("id,research_output_id,storage_path,file_name")
    .eq("id", body.fileId)
    .maybeSingle();
  if (fileError || !file) return json({ error: "Data room file not found." }, 404);

  const { data: nda, error: ndaError } = await userClient
    .from("nda_agreements")
    .select("id")
    .eq("investor_id", authData.user.id)
    .eq("research_output_id", file.research_output_id)
    .maybeSingle();
  if (ndaError || !nda) return json({ error: "An NDA signature is required." }, 403);

  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceRoleKey) return json({ error: "Data room service is not configured." }, 503);
  const admin = createClient(supabaseUrl, serviceRoleKey);
  const { data: signed, error: signedError } = await admin.storage
    .from("nda-data-rooms")
    .createSignedUrl(file.storage_path, 900);
  if (signedError || !signed?.signedUrl) {
    return json({ error: "Could not create a temporary data room URL." }, 502);
  }
  return json({
    signedUrl: signed.signedUrl,
    expiresInSeconds: 900,
    fileName: file.file_name
  });
});
