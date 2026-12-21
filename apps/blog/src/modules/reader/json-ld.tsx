// Structured data as a script. JSON.stringify does not make a string safe inside <script>: a "</script>" in a title would end it, so "<" goes
// out as \u003c (the form Next's own JSON-LD guide shows)
export const JsonLd = ({ data }: { data: object }) => (
  <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />
);
