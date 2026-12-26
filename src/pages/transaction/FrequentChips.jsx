// 자주 쓰는 거래 칩
// props : items [{key, name, amount, item}], onPick(item), scroll(true면 한 줄 가로 스크롤)
function FrequentChips({items, onPick, scroll = false}) {
  if (!items.length) return null;
  return (
    <div className="frequent">
      <span className="frequent-label">자주 쓰는 거래</span>
      <div className={`frequent-chips${scroll ? ' is-scroll' : ''}`}>
        {items.map((f) => (
          <button key={f.key} type="button" className="frequent-chip" onClick={() => onPick(f.item)}>
            <span className="frequent-chip-name">{f.name}</span>
            <span className="frequent-chip-amount">{f.amount.toLocaleString()}원</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default FrequentChips;
