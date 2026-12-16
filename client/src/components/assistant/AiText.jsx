import { parseAiText } from '@/lib/aiText';

function Runs({ runs }) {
  return runs.map((run, i) => (run.bold ? <strong key={i}>{run.text}</strong> : run.text));
}

// React elements only: the model's text is never HTML.
export function AiText({ text }) {
  return parseAiText(text).map((block, i) => {
    if (block.type === 'ul') {
      return (
        <ul key={i} className="my-1 list-disc space-y-0.5 pl-5">
          {block.items.map((item, j) => (
            <li key={j}>
              <Runs runs={item} />
            </li>
          ))}
        </ul>
      );
    }
    if (block.type === 'ol') {
      return (
        <ol key={i} start={block.start} className="my-1 list-decimal space-y-0.5 pl-5">
          {block.items.map((item, j) => (
            <li key={j}>
              <Runs runs={item} />
            </li>
          ))}
        </ol>
      );
    }
    return (
      <p key={i} className="my-1">
        {block.lines.map((line, j) => (
          <span key={j}>
            {j > 0 && <br />}
            <Runs runs={line} />
          </span>
        ))}
      </p>
    );
  });
}
