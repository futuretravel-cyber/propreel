/**
 * Seed the 10 built-in PropReel text-template presets into propreel-templates.
 *
 * Usage: npm run seed:presets
 * The API also serves PRESET_TEMPLATES directly (read-only), so this script
 * makes the seed data available in the table for admin/reporting and keeps
 * the preset contract in one place (lib/textTemplates.ts).
 */
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config({ path: '.env' });

import { TABLES, putItem } from '../lib/db';
import { PRESET_TEMPLATES } from '../lib/textTemplates';

async function main() {
  for (const preset of PRESET_TEMPLATES) {
    await putItem(TABLES.TEMPLATES, {
      userId: '__preset__',
      id: preset.id,
      kind: 'preset',
      name: preset.name,
      category: preset.category,
      aspectRatio: preset.aspectRatio,
      layers: preset.layers,
      isDefault: false,
      createdAt: preset.createdAt,
      updatedAt: preset.updatedAt,
    });
    console.log(`Seeded preset: ${preset.id} — ${preset.name}`);
  }
  console.log(`Done — ${PRESET_TEMPLATES.length} presets written to ${TABLES.TEMPLATES}`);
}

main().catch(err => {
  console.error('Preset seed failed:', err);
  process.exit(1);
});
