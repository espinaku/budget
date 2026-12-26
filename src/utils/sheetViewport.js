// 키패드가 뜬 폰 화면에서 시트가 차지할 자리 계산 (Sheet.jsx에서 사용)

const KEYBOARD_MIN = 80; // 이보다 많이 줄면 키패드로 봄

// fullHeight : 키패드가 없을 때의 화면 높이, layoutHeight : 고정 요소가 기준으로 삼는 높이
// height·offsetTop : 지금 보이는 영역 (visualViewport)
//   open    : 키패드가 떠 있는지. iOS는 화면을 통째로 밀어 올리기도 하므로(offsetTop) 밀린 양과 상관없이 줄어든 높이로 판단
//   covered : 시트 아래쪽에서 아직 가려진 높이 (밀려 올라간 만큼은 이미 보임)
export const sheetViewport = ({fullHeight, layoutHeight, height, offsetTop}) => ({
  open : fullHeight - height > KEYBOARD_MIN,
  covered : Math.max(0, Math.round(layoutHeight - height - offsetTop)),
  top : Math.max(0, Math.round(offsetTop)),
});

// el이 dx·dy 방향으로 끌었을 때 더 스크롤될 수 있는지 (손가락을 위로 = dy 음수 = 아래 내용으로)
export const canScroll = (el, dx, dy) => {
  const horizontal = Math.abs(dx) > Math.abs(dy);
  const style = getComputedStyle(el);
  if (!/auto|scroll/.test(horizontal ? style.overflowX : style.overflowY)) return false;
  const [pos, max, delta] = horizontal
    ? [el.scrollLeft, el.scrollWidth - el.clientWidth, dx]
    : [el.scrollTop, el.scrollHeight - el.clientHeight, dy];
  return delta < 0 ? pos < max - 1 : pos > 0;
};
