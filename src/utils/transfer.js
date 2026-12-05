import {transferKindOf} from '../db/transactionRules.js';

export const TRANSFER_KIND_LABEL = {
  CARD_PAYMENT : '카드대금',
  SAVING : '저축·투자',
  WITHDRAWAL : '해지·인출',
  MOVE : '자산 이동',
};

// 이체 종류 표시 이름. 자산을 찾지 못하면(삭제 등) '이체'
export const transferKind = (fromAsset, toAsset) => {
  if (!toAsset) return '이체';
  return TRANSFER_KIND_LABEL[transferKindOf(fromAsset?.type, toAsset.type)];
};
