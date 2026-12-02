import type { ExerciseRecommendation } from "@ccc/shared";

export function RecommendationSources({ citations }: { citations: ExerciseRecommendation["citations"] }) {
  if (citations.length === 0) return null;
  return <details className="rounded-md border border-line px-3 py-1.5 text-xs text-ink-2">
    <summary className="w-fit cursor-pointer font-medium text-green-ink">הצגת מקורות</summary>
    <ul className="mt-2 space-y-2 border-s-2 border-line ps-3">
      {citations.map((citation, index) => <li key={`${citation.chunkId}-${index}`}>
        {citation.url ? <a className="underline" href={citation.url} target="_blank" rel="noopener noreferrer">{citation.title} · {citation.locator}</a>
          : <span>{citation.title} · {citation.locator}</span>}
        <blockquote className="mt-1" dir="auto">“{citation.quote}”</blockquote>
      </li>)}
    </ul>
  </details>;
}
