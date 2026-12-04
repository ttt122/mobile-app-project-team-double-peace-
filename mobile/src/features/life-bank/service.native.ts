import { getLifeBankDatabase } from '@/data/database.native';
import { guestScope, type DataScope } from '@/data/scope';
import { createLifeBankService } from '@/services/life-bank';

export async function openLifeBank(scope: DataScope = guestScope) {
  return createLifeBankService(await getLifeBankDatabase(scope));
}
