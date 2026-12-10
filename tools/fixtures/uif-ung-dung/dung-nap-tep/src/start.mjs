// Bộ nạp của lõi, có `module`: lõi tự khai <module>.item.stepped (AC-6 phải qua).
import { loadItemTypesFile } from '@bizcity/module-sdk';
export const nap = () => loadItemTypesFile(new URL('../bizcity.item-lifecycle.json', import.meta.url).pathname, { module: 'mine' });
