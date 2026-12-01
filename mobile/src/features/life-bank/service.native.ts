import { getLifeBankDatabase } from '@/data/database.native';
import { createLifeBankService } from '@/services/life-bank';

export async function openLifeBank() {
  return createLifeBankService(await getLifeBankDatabase());
}
