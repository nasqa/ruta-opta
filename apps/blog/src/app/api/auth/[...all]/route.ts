// Placeholder: Better Auth answers here (workstream B replaces this file). Outside [locale] and blog-neutral, so Google's redirect URI and the
// session cookie survive the platform's arrival
const notImplemented = () => Response.json({ error: 'Sign-in is not available yet.' }, { status: 501 });

export { notImplemented as GET, notImplemented as POST };
