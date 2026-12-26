export function escapeHtml(value: unknown): string {
  const entities: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  };
  return String(value ?? "").replace(/[&<>"']/g, (character) => entities[character] || character);
}

export function buildWelcomeEmail(fullName: string, siteUrl: string) {
  const greeting = escapeHtml(fullName || "Researcher");
  const link = escapeHtml(siteUrl);
  const subject = "Welcome to the RMRDC Digital Library";
  const text = `Dear ${fullName || "Researcher"},\n\nWelcome to the RMRDC Digital Library. Your email is confirmed and your account is ready. Sign in to explore publications, research opportunities, and resources for your role.\n\nVisit the RMRDC Digital Library: ${siteUrl}\n\nRMRDC CAS`;
  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#153321;max-width:680px">
      <h2 style="color:#0f5a2d">Welcome to the RMRDC Digital Library</h2>
      <p>Dear ${greeting},</p>
      <p>Your email is confirmed and your account is ready. Sign in to explore publications, research opportunities, and resources for your role.</p>
      <p><a href="${link}" style="display:inline-block;background:#0f5a2d;color:#ffffff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:bold">Visit the RMRDC Digital Library</a></p>
      <p style="color:#5c6f63;font-size:13px">RMRDC CAS</p>
    </div>`;

  return { subject, text, html };
}
