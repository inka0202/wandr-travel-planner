import { MESSAGES } from '@/lib/messages';
import { memberName, roleLabel } from '@/lib/sharing';

const ROLES = ['editor', 'viewer'];

// Read-only unless `manage` is given (the owner's sharing panel).
export function MemberList({ members, currentUserId, manage }) {
  return (
    <ul className="divide-y divide-navy-100">
      {members.map((m) => {
        const name = memberName(m);
        const selectId = `role-${m.userId}`;
        return (
          <li key={m.userId} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div className="min-w-0">
              <p className="truncate font-medium text-navy-900">
                {m.userId === currentUserId ? MESSAGES.YOU(name) : name}
              </p>
              {m.email && <p className="truncate text-sm text-navy-500">{m.email}</p>}
            </div>
            {manage && m.role !== 'owner' ? (
              <div className="flex items-center gap-2">
                <label htmlFor={selectId} className="sr-only">
                  {name}
                </label>
                <select
                  id={selectId}
                  value={m.role}
                  disabled={manage.disabled || manage.rolesLocked}
                  onChange={(e) => manage.onRoleChange(m, e.target.value)}
                  className="min-h-11 rounded-lg border-navy-200 text-sm"
                >
                  {ROLES.map((role) => (
                    <option key={role} value={role}>
                      {roleLabel(role)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={manage.disabled}
                  onClick={() => manage.onRemove(m)}
                  className="min-h-11 rounded-lg px-3 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  {MESSAGES.REMOVE}
                </button>
              </div>
            ) : (
              <span className="text-sm text-navy-500">{roleLabel(m.role)}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
