import {useEffect, useRef} from "react";
import FormField from "../../components/common/FormField.jsx";
import Icon from "../../components/common/Icon.jsx";
import Input from "../../components/common/Input.jsx";
import Select from "../../components/common/Select.jsx";

const TYPE_LABEL = {EXPENSE : '지출', INCOME : '수입', TRANSFER : '이체'};

// 카테고리·태그를 누르면 키패드를 내려 나머지 항목까지 보여 줌 (iOS는 버튼을 눌러도 키패드가 그대로임)
const closeKeyboard = (e) => {
  if (e.target.closest('button') && document.activeElement?.matches('input')) document.activeElement.blur();
};

// 고르는 버튼 묶음. 키패드가 떠 있으면 한 줄 가로 스크롤이 되므로(CSS) 고른 버튼이 보이게 밀어 줌
function OptionRow({label, activeKey, children}) {
  const ref = useRef(null);
  useEffect(() => {
    const row = ref.current;
    const active = row?.querySelector('.is-active');
    if (!active) return;
    const left = active.offsetLeft - row.offsetLeft;
    if (left < row.scrollLeft || left + active.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = left - 20;
  }, [activeKey]);
  return (
    <div className="entry-group" role="group" aria-label={label}>
      <span className="entry-label">{label}</span>
      <div className="entry-options" ref={ref} onClick={closeKeyboard}>{children}</div>
    </div>
  );
}

// 거래 추가 2단계: 내용·카테고리·태그·자산·날짜. 위의 금액을 누르면 숫자판으로 돌아감
// props : form, memoText/onMemoChange(내용 입력칸), autoFocus, categories, tags(고른 카테고리의 태그),
//         onPickCategory(id), onPickTag(tag | null), onChange(select/date 이벤트),
//         assetOptions, toAssetOptions, categoryError, assetError, amountError, onBack
function EntryDetail({
  form, memoText, onMemoChange, autoFocus, categories, tags, onPickCategory, onPickTag, onChange,
  assetOptions, toAssetOptions, categoryError, assetError, amountError, onBack,
}) {
  const isTransfer = form.type === 'TRANSFER';
  const same = (a, b) => String(a) === String(b);

  return (
    <div className="entry-detail">
      <button type="button" className="entry-amount" aria-label="금액 고치기" onClick={onBack}>
        <Icon name="back" size={18}/>
        <span className={`chip chip--${form.type.toLowerCase()}`}>{TYPE_LABEL[form.type]}</span>
        <span className="entry-amount-value">{Number(form.amount || 0).toLocaleString()}원</span>
      </button>
      {amountError && <span className="form-field-error">{amountError}</span>}

      <FormField label="내용">
        <Input aria-label="내용" value={memoText} onChange={onMemoChange} maxLength={100} placeholder="예: 점심 #외식 (비워도 됨)"
               enterKeyHint="done" autoFocus={autoFocus}/>
      </FormField>

      {!isTransfer && (
        <>
          <OptionRow label="카테고리" activeKey={form.categoryId}>
            {categories.map((c) => (
              <button key={c.id} type="button" aria-pressed={same(c.id, form.categoryId)}
                      className={`entry-option${same(c.id, form.categoryId) ? ' is-active' : ''}`}
                      onClick={() => onPickCategory(c.id)}>
                {c.icon} {c.name}
              </button>
            ))}
          </OptionRow>
          {categoryError && <span className="form-field-error">{categoryError}</span>}
        </>
      )}

      {!isTransfer && form.categoryId && tags.length > 0 && (
        <OptionRow key={form.categoryId} label="태그" activeKey={form.tagId}>
          {tags.map((t) => {
            const active = same(t.id, form.tagId);
            return (
              <button key={t.id} type="button" aria-pressed={active} className={`entry-option${active ? ' is-active' : ''}`}
                      onClick={() => onPickTag(active ? null : t)}>#{t.name}</button>
            );
          })}
        </OptionRow>
      )}

      <div className="form-row">
        <FormField label={isTransfer ? '출금 자산' : '자산'}>
          <Select name="assetId" options={assetOptions} value={form.assetId ?? ''} onChange={onChange}
                  placeholder={isTransfer ? '선택하세요' : '선택 안 함'}/>
        </FormField>
        {isTransfer && (
          <FormField label="입금 자산" error={assetError}>
            <Select name="toAssetId" options={toAssetOptions} value={form.toAssetId ?? ''} onChange={onChange}
                    placeholder="선택하세요"/>
          </FormField>
        )}
        <FormField label="거래일">
          <Input type="date" name="transactionDate" value={form.transactionDate} onChange={onChange} required/>
        </FormField>
      </div>
    </div>
  );
}

export default EntryDetail;
