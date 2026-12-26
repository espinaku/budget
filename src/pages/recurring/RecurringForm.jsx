import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {getCategories} from "../../api/categoryApi.js";
import {getAssets} from "../../api/assetApi.js";
import {getTags} from "../../api/tagApi.js";
import Button from "../../components/common/Button.jsx";
import FormField from "../../components/common/FormField.jsx";
import Input from "../../components/common/Input.jsx";
import Select from "../../components/common/Select.jsx";
import {getCurrentMonth, shiftMonth} from "../../utils/month.js";
import {isCardType} from "../asset/assetLabels.js";

const TYPE_OPTIONS = [
  {value : 'EXPENSE', label : '지출'},
  {value : 'INCOME', label : '수입'},
  {value : 'TRANSFER', label : '이체 (적금 등)'},
];
const DAY_OPTIONS = Array.from({length : 31}, (_, i) => ({value : String(i + 1), label : i === 30 ? '31일 (말일)' : `${i + 1}일`}));
const NAME_MAX_LENGTH = 100;

const toForm = (r) => ({
  name : r?.name ?? '',
  type : r?.type ?? 'EXPENSE',
  amount : r?.amount != null ? String(r.amount) : '',
  dayOfMonth : String(r?.dayOfMonth ?? 1),
  shiftWeekend : r?.shiftWeekend !== false,
  startMonth : r?.startMonth ?? getCurrentMonth(),
  endMonth : r?.endMonth ?? '',
  categoryId : r?.categoryId != null ? String(r.categoryId) : '',
  tagId : r?.tagId != null ? String(r.tagId) : '',
  assetId : r?.assetId != null ? String(r.assetId) : '',
  toAssetId : r?.toAssetId != null ? String(r.toAssetId) : '',
  amountChanges : (r?.amountChanges ?? []).map((c) => ({fromMonth : c.fromMonth, amount : String(c.amount)})),
});

const digits = (value) => value.replace(/[^\d]/g, '');
const withComma = (value) => (value ? Number(value).toLocaleString() : '');

// props
//   initialValue : 수정 시 기존 recurring, 생성 시 undefined
//   onSubmit(payload), onCancel(), onDelete() (수정 시), submitting
function RecurringForm({initialValue, onSubmit, onCancel, onDelete, submitting}) {
  const isEdit = !!initialValue?.id;
  const [form, setForm] = useState(() => toForm(initialValue));
  const [error, setError] = useState('');

  const {data : categories} = useQuery({queryKey : ['categories'], queryFn : getCategories});
  const {data : assets} = useQuery({queryKey : ['assets'], queryFn : () => getAssets()});
  const {data : tags} = useQuery({
    queryKey : ['tags', form.categoryId ? Number(form.categoryId) : 'ALL'],
    queryFn : () => getTags(form.categoryId ? Number(form.categoryId) : undefined),
    enabled : !!form.categoryId,
  });

  const isTransfer = form.type === 'TRANSFER';
  const set = (changes) => {
    setForm((prev) => ({...prev, ...changes}));
    setError('');
  };
  const handleChange = (e) => set({[e.target.name] : e.target.value});

  const categoryOptions = (categories ?? []).filter((c) => c.isVisible || String(c.id) === form.categoryId)
    .map((c) => ({value : String(c.id), label : `${c.icon ?? ''} ${c.name}`.trim()}));
  const tagOptions = [{value : '', label : '없음'}, ...(tags ?? []).map((t) => ({value : String(t.id), label : `#${t.name}`}))];
  const assetList = assets ?? [];
  // 이체 출금은 카드류 불가, 입금은 체크카드 불가 (거래 규칙과 동일)
  const fromOptions = assetList.filter((a) => !isTransfer || !isCardType(a.type)).map((a) => ({value : String(a.id), label : a.name}));
  const toOptions = assetList.filter((a) => a.type !== 'CHECK_CARD' && String(a.id) !== form.assetId)
    .map((a) => ({value : String(a.id), label : a.name}));

  // ---- 금액 변경 예약 ----
  const setChange = (index, changes) => set({
    amountChanges : form.amountChanges.map((c, i) => (i === index ? {...c, ...changes} : c)),
  });
  const removeChange = (index) => set({amountChanges : form.amountChanges.filter((_, i) => i !== index)});
  // 새 예약: 마지막 예약(없으면 시작 달·이번 달 중 늦은 쪽) 1년 뒤, 금액은 직전 금액으로 채움
  const addChange = () => {
    const last = form.amountChanges.at(-1);
    const baseMonth = last?.fromMonth || (form.startMonth > getCurrentMonth() ? form.startMonth : getCurrentMonth());
    set({amountChanges : [...form.amountChanges, {fromMonth : shiftMonth(baseMonth, 12), amount : last?.amount || form.amount}]});
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setError('이름을 입력해 주세요.');
    if (!Number(form.amount)) return setError('금액을 입력해 주세요.');
    if (!isTransfer && !form.categoryId) return setError('카테고리를 선택해 주세요.');
    if (isTransfer && (!form.assetId || !form.toAssetId)) return setError('출금 자산과 입금 자산을 선택해 주세요.');
    if (form.endMonth && form.endMonth < form.startMonth) return setError('종료 달은 시작 달 이후여야 합니다.');
    const changes = form.amountChanges.filter((c) => c.fromMonth || c.amount);
    if (changes.some((c) => !c.fromMonth || !Number(c.amount))) return setError('금액 변경의 달과 금액을 모두 입력해 주세요.');
    if (new Set(changes.map((c) => c.fromMonth)).size !== changes.length) return setError('같은 달의 금액 변경이 두 번 있습니다.');

    onSubmit({
      ...form,
      name : form.name.trim(),
      amount : Number(form.amount),
      dayOfMonth : Number(form.dayOfMonth),
      endMonth : form.endMonth || null,
      amountChanges : changes.map((c) => ({fromMonth : c.fromMonth, amount : Number(c.amount)})),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="form-card recurring-form" onClick={(e) => e.stopPropagation()}>
      <div className="form-row">
        <FormField label="이름 (거래 메모)">
          <Input name="name" value={form.name} onChange={handleChange} maxLength={NAME_MAX_LENGTH} placeholder="자동차 보험료"/>
        </FormField>
        <FormField label="종류">
          <Select name="type" value={form.type} options={TYPE_OPTIONS}
                  onChange={(e) => set({type : e.target.value, toAssetId : '', ...(e.target.value === 'TRANSFER' ? {categoryId : '', tagId : ''} : {})})}/>
        </FormField>
      </div>

      <div className="form-row">
        <FormField label="매월 금액">
          <Input inputMode="numeric" value={withComma(form.amount)} placeholder="50,000"
                 onChange={(e) => set({amount : digits(e.target.value).slice(0, 15)})}/>
        </FormField>
        <FormField label="매월 거래일">
          <Select name="dayOfMonth" value={form.dayOfMonth} options={DAY_OPTIONS} onChange={handleChange}/>
        </FormField>
      </div>

      <label className="checkbox-field recurring-weekend">
        <input type="checkbox" checked={form.shiftWeekend} onChange={(e) => set({shiftWeekend : e.target.checked})}/>
        거래일이 주말이면 월요일로 미루기
      </label>

      {isTransfer ? (
        <div className="form-row">
          <FormField label="출금 자산">
            <Select name="assetId" value={form.assetId} options={fromOptions} placeholder="선택" onChange={handleChange}/>
          </FormField>
          <FormField label="입금 자산">
            <Select name="toAssetId" value={form.toAssetId} options={toOptions} placeholder="선택" onChange={handleChange}/>
          </FormField>
        </div>
      ) : (
        <>
          <div className="form-row">
            <FormField label="카테고리">
              <Select name="categoryId" value={form.categoryId} options={categoryOptions} placeholder="선택"
                      onChange={(e) => set({categoryId : e.target.value, tagId : ''})}/>
            </FormField>
            <FormField label="태그">
              <Select name="tagId" value={form.tagId} options={tagOptions} onChange={handleChange} disabled={!form.categoryId}/>
            </FormField>
          </div>
          <FormField label="결제 자산 (선택)">
            <Select name="assetId" value={form.assetId} options={[{value : '', label : '지정 안 함'}, ...fromOptions]}
                    onChange={handleChange}/>
          </FormField>
        </>
      )}

      <div className="form-row">
        <FormField label="시작 달">
          <Input type="month" name="startMonth" value={form.startMonth} onChange={handleChange} required/>
        </FormField>
        <FormField label="종료 달 (선택)">
          <Input type="month" name="endMonth" value={form.endMonth} onChange={handleChange}/>
        </FormField>
      </div>
      {!isEdit && (
        <p className="form-hint">
          거래일 전까지는 예정으로만 보이고, 거래일이 되면 기록됩니다. 이번 달 거래일이 이미 지났으면 저장하자마자 기록되니, 직접 기록해 둔 거래라면 다음 달부터 시작하세요.
        </p>
      )}

      <div className="recurring-changes">
        <div className="recurring-changes-header">
          <span className="recurring-changes-title">금액 변경 예약</span>
          <Button type="button" variant="ghost" size="sm" onClick={addChange}>+ 1년 뒤 금액 추가</Button>
        </div>
        {form.amountChanges.length === 0 ? (
          <p className="form-hint">보험료처럼 해마다 오르는 금액은 바뀌는 달과 금액을 미리 넣어 두면 그 달부터 적용됩니다.</p>
        ) : (
          <ul className="recurring-change-list">
            {form.amountChanges.map((c, i) => (
              <li key={i} className="recurring-change-row">
                <Input type="month" value={c.fromMonth} aria-label="적용 시작 달"
                       onChange={(e) => setChange(i, {fromMonth : e.target.value})}/>
                <span className="recurring-change-label">부터</span>
                <Input inputMode="numeric" value={withComma(c.amount)} aria-label="변경 금액"
                       onChange={(e) => setChange(i, {amount : digits(e.target.value).slice(0, 15)})}/>
                <span className="recurring-change-label">원</span>
                <Button type="button" variant="ghost" size="sm" onClick={() => removeChange(i)}>삭제</Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && <p className="form-field-error">{error}</p>}
      {isEdit && <p className="form-hint">수정 내용은 아직 만들지 않은 달부터 적용됩니다. 이미 만든 거래는 거래 화면에서 고쳐 주세요.</p>}

      <div className="form-actions">
        {onDelete && <Button type="button" variant="danger" size="sm" className="form-actions-delete" onClick={onDelete}>삭제</Button>}
        {onCancel && <Button type="button" variant="ghost" size="sm" onClick={onCancel}>취소</Button>}
        <Button type="submit" size="sm" disabled={submitting}>{submitting ? '저장 중...' : '저장'}</Button>
      </div>
    </form>
  );
}

export default RecurringForm;
