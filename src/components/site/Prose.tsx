/* Text page frame: eyebrow, title, lead and sections in hairline cards. */
export function TextPage({ title, lead, eyebrow, children }: { title: string; lead: React.ReactNode; eyebrow?: string; children: React.ReactNode }) {
  return (
    <div className="cx-wrap cx-page grid gap-8">
      <header className="grid max-w-[820px] gap-4">
        {eyebrow ? <p className="dx-eyebrow">{eyebrow}</p> : null}
        <h1 className="dx-h1">{title}</h1>
        <p className="dx-lead">{lead}</p>
      </header>
      <div className="grid gap-4">{children}</div>
    </div>
  );
}

export function Block({ title, tag, children, id }: { title: string; tag?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="cx-card cx-prose grid gap-3 p-5 sm:p-8" data-reveal>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="cx-h3">{title}</h2>
        {tag}
      </div>
      <div>{children}</div>
    </section>
  );
}
