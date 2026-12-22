/**
 * Handler for get_spc_outlooks tool (NOAA SPC Day 1-3 Convective Outlooks)
 */

import { SpcOutlooksService } from '../services/spcOutlooks.js';
import { validateCoordinates } from '../utils/validation.js';

export async function handleGetSpcOutlooks(
  args: unknown,
  spcService: SpcOutlooksService
): Promise<{ content: Array<{ type: string; text: string }> }> {
  const { latitude, longitude } = validateCoordinates(args);
  const res = await spcService.getOutlooks(latitude, longitude);

  const lines: string[] = [];
  lines.push('# NOAA Storm Prediction Center (SPC) Outlooks');
  lines.push('');
  lines.push(`**Location:** ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`);
  lines.push('');
  lines.push(res.summary);
  lines.push('');
  lines.push('| Outlook | Category | Description | Valid Until |');
  lines.push('|---|---|---|---|');

  for (const o of res.outlooks) {
    lines.push(
      `| Day ${o.day} | **${o.riskCode}** | ${o.riskLabel} | ${o.validUntil || '—'} |`
    );
  }

  lines.push('');
  lines.push('---');
  lines.push(`*Source: NOAA Storm Prediction Center (SPC) · Generated: ${res.generatedAt}*`);

  return {
    content: [{ type: 'text', text: lines.join('\n') }],
  };
}
