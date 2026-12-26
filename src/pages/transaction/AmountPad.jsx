import {useEffect} from "react";
import Button from "../../components/common/Button.jsx";
import FrequentChips from "./FrequentChips.jsx";

const TYPES = [['EXPENSE', '지출'], ['INCOME', '수입'], ['TRANSFER', '이체']];
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', '⌫'];
const ADDS = [[1000, '+1천'], [5000, '+5천'], [10000, '+1만'], [100000, '+10만']];
const MAX_DIGITS = 12;

const press = (amount, key) => {
  if (key === '⌫') return amount.slice(0, -1);
  const next = `${amount}${key}`.replace(/^0+/, '');
  return next.length > MAX_DIGITS ? amount : next;
};
const add = (amount, value) => {
  const next = String(Number(amount || 0) + value);
  return next.length > MAX_DIGITS ? amount : next;
};

// 거래 추가 1단계: 금액 먼저. 폰 키패드 대신 화면 안 숫자판을 써서 바로 누를 수 있음
// props
//   type, onTypeChange(type), typeLocked : 자산 상세의 "이체"처럼 종류가 정해져 있으면 토글 숨김
//   amount(문자열), onAmountChange((prev) => next)
//   frequent [{key, name, amount, item}], onPickFrequent(item)
//   onNext(), onLineMode() : 한 줄 입력으로 전환
function AmountPad({type, onTypeChange, typeLocked, amount, onAmountChange, frequent, onPickFrequent, onNext, onLineMode}) {
  const hasAmount = Number(amount) > 0;

  // PC 키보드: 숫자, Backspace, Enter
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      if (/^\d$/.test(e.key)) onAmountChange((prev) => press(prev, e.key));
      else if (e.key === 'Backspace') onAmountChange((prev) => press(prev, '⌫'));
      else if (e.key === 'Enter' && hasAmount && !e.target.closest?.('button')) onNext();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // 누른 버튼에 포커스가 남으면 이어서 Enter를 칠 때 그 버튼이 또 눌림
  const keepFocus = (e) => e.preventDefault();

  return (
    <>
      <div className="pad">
        {!typeLocked && (
          <div className="seg pad-types" role="group" aria-label="종류">
            {TYPES.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={type === value} onMouseDown={keepFocus}
                      className={`seg-item${type === value ? ' is-active' : ''}`} onClick={() => onTypeChange(value)}>
                {label}
              </button>
            ))}
          </div>
        )}

        <output className={`pad-amount${hasAmount ? '' : ' is-empty'}`} aria-label="금액">
          {Number(amount || 0).toLocaleString()}원
        </output>

        <FrequentChips items={frequent} onPick={onPickFrequent} scroll/>

        <div className="pad-adds">
          {ADDS.map(([value, label]) => (
            <button key={value} type="button" className="pad-add" onMouseDown={keepFocus}
                    onClick={() => onAmountChange((prev) => add(prev, value))}>{label}</button>
          ))}
        </div>

        <div className="pad-keys">
          {KEYS.map((key) => (
            <button key={key} type="button" className="pad-key" aria-label={key === '⌫' ? '한 자리 지우기' : key}
                    onMouseDown={keepFocus} onClick={() => onAmountChange((prev) => press(prev, key))}>{key}</button>
          ))}
        </div>
      </div>

      <div className="form-actions pad-actions">
        <button type="button" className="quick-toggle" onClick={onLineMode}>한 줄로 입력</button>
        <Button type="button" className="pad-next" disabled={!hasAmount} onClick={onNext}>다음</Button>
      </div>
    </>
  );
}

export default AmountPad;
