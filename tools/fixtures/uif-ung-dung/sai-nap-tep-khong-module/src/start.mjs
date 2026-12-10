// Bộ nạp của lõi KHÔNG có `module`: loại được nạp nhưng chưa khai <module>.item.stepped (AC-6 phải bắt).
import { loadItemTypesFile } from '@bizcity/module-sdk';
export const nap = () => loadItemTypesFile(new URL('../bizcity.item-lifecycle.json', import.meta.url).pathname);
