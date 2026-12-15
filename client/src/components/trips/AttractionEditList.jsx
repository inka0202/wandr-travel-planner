import { useState } from 'react';
import { ChevronDown, ChevronUp, GripVertical, X } from 'lucide-react';
import { MESSAGES } from '@/lib/messages';

const iconButton =
  'inline-flex h-11 w-11 items-center justify-center rounded-full text-navy-600 hover:bg-navy-50 disabled:opacity-40';

// Native drag and drop only works with a mouse; touch uses Move up / Move down.
const finePointer = () => window.matchMedia?.('(pointer: fine)').matches ?? false;

export default function AttractionEditList({ attractions, onMove, onRemove }) {
  const [canDrag] = useState(finePointer);
  const [dragFrom, setDragFrom] = useState(null);

  if (!attractions.length) {
    return <p className="text-navy-500">{MESSAGES.NO_ATTRACTIONS_YET}</p>;
  }

  return (
    <ol className="space-y-2">
      {attractions.map((a, i) => (
        <li
          key={a.xid}
          draggable={canDrag}
          onDragStart={(event) => {
            setDragFrom(i);
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', a.xid);
          }}
          onDragOver={(event) => {
            if (dragFrom !== null) event.preventDefault();
          }}
          onDrop={(event) => {
            event.preventDefault();
            if (dragFrom !== null) onMove(dragFrom, i);
            setDragFrom(null);
          }}
          onDragEnd={() => setDragFrom(null)}
          className="flex items-center gap-2 rounded-xl bg-white py-1 pl-2 pr-1 shadow-soft"
        >
          {canDrag && (
            <GripVertical
              size={18}
              aria-hidden="true"
              className="shrink-0 cursor-grab text-navy-400"
            />
          )}
          <span
            aria-hidden="true"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-orange-500 text-sm font-semibold text-navy-900"
          >
            {i + 1}
          </span>
          <span className="min-w-0 flex-1 truncate text-navy-900">{a.name}</span>
          <button
            type="button"
            className={iconButton}
            aria-label={`${MESSAGES.MOVE_UP}: ${a.name}`}
            disabled={i === 0}
            onClick={() => onMove(i, i - 1)}
          >
            <ChevronUp size={18} />
          </button>
          <button
            type="button"
            className={iconButton}
            aria-label={`${MESSAGES.MOVE_DOWN}: ${a.name}`}
            disabled={i === attractions.length - 1}
            onClick={() => onMove(i, i + 1)}
          >
            <ChevronDown size={18} />
          </button>
          <button
            type="button"
            className={iconButton}
            aria-label={`${MESSAGES.REMOVE}: ${a.name}`}
            onClick={() => onRemove(a.xid)}
          >
            <X size={18} />
          </button>
        </li>
      ))}
    </ol>
  );
}
