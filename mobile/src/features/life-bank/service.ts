import type { LifeBankService } from '@/services/life-bank';
import type { DataScope } from '@/data/scope';

export async function openLifeBank(_scope?: DataScope): Promise<LifeBankService | null> {
  return null;
}
