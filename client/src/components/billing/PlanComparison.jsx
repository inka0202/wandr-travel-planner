import { comparisonRows } from '@/lib/billing';
import { MESSAGES } from '@/lib/messages';

export function PlanComparison({ free, plus }) {
  return (
    <table className="w-full text-left text-sm">
      <thead>
        <tr className="border-b border-navy-100 text-navy-900">
          <td />
          <th scope="col" className="py-2 pr-2 font-semibold">
            {MESSAGES.PLAN_FREE}
          </th>
          <th scope="col" className="py-2 font-semibold text-orange-700">
            {MESSAGES.PLUS_TITLE}
          </th>
        </tr>
      </thead>
      <tbody>
        {comparisonRows(free, plus).map((row) => (
          <tr key={row.label} className="border-b border-navy-50 align-top">
            <th scope="row" className="py-2 pr-2 font-medium text-navy-800">
              {row.label}
            </th>
            <td className="py-2 pr-2 text-navy-700">{row.free}</td>
            <td className="py-2 text-navy-900">{row.plus}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
