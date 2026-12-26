import {describe, expect, it} from 'vitest';
import {sheetViewport} from './sheetViewport.js';

const base = {fullHeight : 786, layoutHeight : 786};

describe('시트와 키패드', () => {
  it('키패드 없음', () => {
    expect(sheetViewport({...base, height : 786, offsetTop : 0})).toEqual({open : false, covered : 0, top : 0});
  });
  it('화면은 그대로이고 아래만 가려짐', () => {
    expect(sheetViewport({...base, height : 421, offsetTop : 0})).toEqual({open : true, covered : 365, top : 0});
  });
  it('iOS가 화면을 키패드 높이만큼 밀어 올려도 키패드로 봄', () => {
    expect(sheetViewport({...base, height : 421, offsetTop : 365})).toEqual({open : true, covered : 0, top : 365});
  });
  it('주소창이 접히는 정도는 키패드가 아님', () => {
    expect(sheetViewport({...base, height : 730, offsetTop : 0}).open).toBe(false);
  });
});
