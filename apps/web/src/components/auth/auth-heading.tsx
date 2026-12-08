export function AuthHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-8">
      <h1 className="font-display text-4xl font-extrabold uppercase leading-none tracking-tight text-fg">{title}</h1>
      <p className="mt-3 text-muted">{subtitle}</p>
    </div>
  );
}
