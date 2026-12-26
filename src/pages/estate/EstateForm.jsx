import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {getRecurrings} from "../../api/recurringApi.js";
import Button from "../../components/common/Button.jsx";
import FormField from "../../components/common/FormField.jsx";
import Input from "../../components/common/Input.jsx";
import Select from "../../components/common/Select.jsx";
import {METHOD_LABEL} from "./estateLabels.js";

const METHOD_OPTIONS = Object.entries(METHOD_LABEL).map(([value, label]) => ({value, label}));
const EMPTY_LOAN = {name : '', principal : '', balance : '', rate : '', method : 'EQUAL_PAYMENT', maturity : '', recurringId : ''};

const text = (v) => (v == null ? '' : String(v));
const toLoanForm = (l) => ({
  key : l.key, name : l.name, principal : text(l.principal), balance : text(l.currentBalance), rate : text(l.rate),
  method : l.method, maturity : l.maturity, recurringId : text(l.recurringId),
});
const digits = (value) => value.replace(/[^\d]/g, '').slice(0, 13);
const decimal = (value) => value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1').slice(0, 6);
const withComma = (value) => (value ? Number(value).toLocaleString() : '');

// 억·만 단위로 읽어 줌 (0을 하나 더 넣는 실수를 알아채도록)
const readable = (value) => {
  const n = Number(value);
  if (n < 10000) return '';
  const [eok, man] = [Math.floor(n / 100000000), Math.floor((n % 100000000) / 10000)];
  return `${[eok && `${eok}억`, man && `${man.toLocaleString()}만`].filter(Boolean).join(' ')}원`;
};

function MoneyField({label, value, onChange, placeholder}) {
  return (
    <FormField label={label}>
      <Input inputMode="numeric" aria-label={label} value={withComma(value)} placeholder={placeholder}
             onChange={(e) => onChange(digits(e.target.value))}/>
      <span className="estate-readable">{readable(value)}</span>
    </FormField>
  );
}

// 부동산과 대출 입력. props : initialValue(getEstates 항목, 추가면 undefined), onSubmit, onCancel, onDelete, submitting
function EstateForm({initialValue, onSubmit, onCancel, onDelete, submitting}) {
  const [form, setForm] = useState(() => ({
    name : initialValue?.name ?? '',
    value : text(initialValue?.value),
    purchasePrice : text(initialValue?.purchasePrice),
    loans : initialValue ? initialValue.loans.map(toLoanForm) : [EMPTY_LOAN],
  }));
  const [error, setError] = useState('');
  const {data : recurrings} = useQuery({queryKey : ['recurrings'], queryFn : getRecurrings});
  const recurringOptions = [
    {value : '', label : '연결 안 함'},
    ...(recurrings ?? []).filter((r) => r.type !== 'INCOME').map((r) => ({value : String(r.id), label : `${r.name} (${r.amount.toLocaleString()}원)`})),
  ];

  const set = (changes) => {
    setForm((prev) => ({...prev, ...changes}));
    setError('');
  };
  const setLoan = (index, changes) => set({loans : form.loans.map((l, i) => (i === index ? {...l, ...changes} : l))});

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setError('이름을 입력해 주세요.');
    if (!Number(form.value)) return setError('현재 시세를 입력해 주세요.');
    for (const l of form.loans) {
      if (!Number(l.principal)) return setError('처음 빌린 금액을 입력해 주세요.');
      if (l.balance === '') return setError('지금 남은 대출을 입력해 주세요.');
      if (Number(l.balance) > Number(l.principal)) return setError('남은 대출이 처음 빌린 금액보다 많습니다.');
      if (l.rate === '' || !(Number(l.rate) <= 30)) return setError('금리를 확인해 주세요. (예: 3.5)');
      if (!l.maturity) return setError('만기를 입력해 주세요.');
    }
    onSubmit({
      name : form.name.trim(),
      value : Number(form.value),
      purchasePrice : Number(form.purchasePrice) || null,
      loans : form.loans.map((l) => ({...l, principal : Number(l.principal), balance : Number(l.balance), rate : Number(l.rate)})),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="form-card estate-form">
      <FormField label="이름">
        <Input aria-label="이름" value={form.name} maxLength={30} placeholder="우리집" onChange={(e) => set({name : e.target.value})}/>
      </FormField>
      <div className="form-row">
        <MoneyField label="구매 금액" value={form.purchasePrice} placeholder="350,000,000" onChange={(purchasePrice) => set({purchasePrice})}/>
        <MoneyField label="현재 시세 (대략)" value={form.value} placeholder="400,000,000" onChange={(value) => set({value})}/>
      </div>

      {form.loans.map((l, i) => (
        <fieldset key={l.key ?? i} className="estate-loan-fields">
          <legend>대출{form.loans.length > 1 ? ` ${i + 1}` : ''}</legend>
          <div className="form-row">
            <MoneyField label="처음 빌린 금액" value={l.principal} placeholder="250,000,000" onChange={(principal) => setLoan(i, {principal})}/>
            <MoneyField label="지금 남은 대출" value={l.balance} placeholder="180,000,000" onChange={(balance) => setLoan(i, {balance})}/>
          </div>
          <div className="form-row">
            <FormField label="금리 (연 %)">
              <Input inputMode="decimal" aria-label="금리" value={l.rate} placeholder="3.5" onChange={(e) => setLoan(i, {rate : decimal(e.target.value)})}/>
            </FormField>
            <FormField label="만기 (연·월)">
              <Input type="month" aria-label="만기" value={l.maturity} onChange={(e) => setLoan(i, {maturity : e.target.value})}/>
            </FormField>
          </div>
          <div className="form-row">
            <FormField label="갚는 방식">
              <Select aria-label="갚는 방식" value={l.method} options={METHOD_OPTIONS} onChange={(e) => setLoan(i, {method : e.target.value})}/>
            </FormField>
            <FormField label="매달 내는 자동 거래">
              <Select aria-label="매달 내는 자동 거래" value={l.recurringId} options={recurringOptions} onChange={(e) => setLoan(i, {recurringId : e.target.value})}/>
            </FormField>
          </div>
          <div className="form-row">
            <FormField label="대출 이름 (선택)">
              <Input aria-label="대출 이름" value={l.name} maxLength={30} placeholder="주택담보대출" onChange={(e) => setLoan(i, {name : e.target.value})}/>
            </FormField>
            <Button type="button" variant="ghost" size="sm" className="estate-loan-remove"
                    onClick={() => set({loans : form.loans.filter((_, x) => x !== i)})}>이 대출 빼기</Button>
          </div>
        </fieldset>
      ))}
      <Button type="button" variant="ghost" size="sm" onClick={() => set({loans : [...form.loans, EMPTY_LOAN]})}>+ 대출 추가</Button>
      <p className="form-hint">
        남은 대출은 은행 앱에 나온 금액을 그대로 넣으세요. 자동 거래와 연결하면 그 뒤로 납부가 기록될 때마다 원금만큼 줄어듭니다.
      </p>

      {error && <p className="form-field-error" role="alert">{error}</p>}
      <div className="form-actions">
        {onDelete && <Button type="button" variant="danger" size="sm" className="form-actions-delete" onClick={onDelete}>삭제</Button>}
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>취소</Button>
        <Button type="submit" size="sm" disabled={submitting}>{submitting ? '저장 중...' : '저장'}</Button>
      </div>
    </form>
  );
}

export default EstateForm;
