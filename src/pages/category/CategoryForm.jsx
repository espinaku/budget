import {useState} from "react";
import Button from "../../components/common/Button.jsx";
import Input from "../../components/common/Input.jsx";
import FormField from "../../components/common/FormField.jsx";

const EMPTY = {name : '', icon : '', color : ''};

const NAME_MAX_LENGTH = 30; // DB name 컬럼 varchar(30)
const ICON_MAX_LENGTH = 30; // DB icon 컬럼 varchar(30)
// 기본 카테고리 색 + 자동 배정 색
const COLOR_PRESETS = [
  '#4A90D9', '#E67E22', '#9B59B6', '#1E8449', '#1ABC9C', '#E91E63', '#F1C40F', '#95A5A6',
  '#5C6BC0', '#26A69A', '#8D6E63', '#00ACC1', '#7CB342', '#FFA726', '#78909C', '#EF5350',
];
const sameColor = (a, b) => (a ?? '').toUpperCase() === b.toUpperCase();

// props
//   initialValue        : 수정 시 기존 category 객체, 생성 시 undefined
//   onSubmit            : (payload) => void
//   onCancel            : () => void
//   onDelete            : () => void  (수정 시 삭제 가능한 경우에만 전달)
//   submitting          : boolean
function CategoryForm({initialValue, onSubmit, onCancel, onDelete, submitting}) {
  const [form, setForm] = useState({...EMPTY, ...initialValue});
  const [nameError, setNameError] = useState('');

  const handleChange = (e) => {
    const {name, value} = e.target;
    setForm((prev) => ({...prev, [name]: value}));
    if (name === 'name') setNameError('');
  };

  const handelSubmit = (e) => {
    e.preventDefault();

    const name = form.name.trim();
    if (!name) {
      setNameError('카테고리 이름을 입력해주세요.');
      return;
    }

    const payload = {
      name,
      icon : form.icon,
      color : form.color
    };
    onSubmit(payload);
  };

  return (
      <form onSubmit={handelSubmit} className="form-card">
        <div className="form-row">
          <FormField label="이름" error={nameError}>
            <Input name="name" value={form.name} onChange={handleChange} maxLength={NAME_MAX_LENGTH} required />
          </FormField>
          <FormField label="아이콘">
            <Input name="icon" value={form.icon} onChange={handleChange} maxLength={ICON_MAX_LENGTH} />
          </FormField>
        </div>
        <FormField label="색상">
          <div className="color-picker">
            {COLOR_PRESETS.map((color) => (
              <button key={color} type="button" className={`color-swatch${sameColor(form.color, color) ? ' is-active' : ''}`}
                      style={{background : color}} aria-label={`색상 ${color}`} aria-pressed={sameColor(form.color, color)}
                      onClick={() => setForm((prev) => ({...prev, color}))}/>
            ))}
            <label className="color-swatch color-swatch--custom" title="직접 고르기"
                   style={{background : form.color && !COLOR_PRESETS.some((c) => sameColor(form.color, c)) ? form.color : undefined}}>
              <input type="color" value={/^#[0-9a-f]{6}$/i.test(form.color ?? '') ? form.color : '#888888'}
                     onChange={(e) => setForm((prev) => ({...prev, color : e.target.value}))} aria-label="색상 직접 고르기"/>
              +
            </label>
          </div>
          {!initialValue && !form.color && <p className="form-hint">고르지 않으면 이름에 맞춰 자동으로 정해집니다.</p>}
        </FormField>

        <div className="form-actions">
          {onDelete && <Button type="button" variant="danger" size="sm" className="form-actions-delete" onClick={onDelete}>삭제</Button>}
          {onCancel && <Button type="button" variant="ghost" size="sm" onClick={onCancel}>취소</Button>}
          <Button type="submit" size="sm" disabled={submitting}>
            {submitting ? '저장 중...' : '저장'}
          </Button>
        </div>
      </form>
  );
}

export default CategoryForm;