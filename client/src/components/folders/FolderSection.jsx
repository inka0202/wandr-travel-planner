import { useId } from 'react';
import { ChevronDown } from 'lucide-react';
import clsx from 'clsx';
import { Menu } from '@/components/ui/Menu';
import { MESSAGES } from '@/lib/messages';

export function FolderSection({ title, count, collapsed, onToggle, menuItems, children }) {
  const panelId = useId();
  return (
    <section className="mb-8">
      <div className="mb-4 flex items-center gap-2 border-b border-navy-100 pb-2">
        <h2 className="min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={!collapsed}
            aria-controls={panelId}
            onClick={onToggle}
            className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg text-left focus:outline-none focus:ring-2 focus:ring-orange-600"
          >
            <ChevronDown
              size={18}
              aria-hidden="true"
              className={clsx(
                'shrink-0 text-navy-500 transition-transform',
                collapsed && '-rotate-90',
              )}
            />
            <span className="truncate font-serif text-xl text-navy-900">{title}</span>
            <span className="shrink-0 text-sm text-navy-500">{MESSAGES.TRIP_COUNT(count)}</span>
          </button>
        </h2>
        {menuItems && <Menu label={MESSAGES.FOLDER_ACTIONS} items={menuItems} />}
      </div>
      <div id={panelId} hidden={collapsed}>
        {children}
      </div>
    </section>
  );
}
