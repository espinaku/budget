import {useState} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {inspectBackup, restoreBackup} from "../../api/backupApi.js";
import {getErrorMessage} from "../../api/errorMessage.js";
import {formatDateTime} from "./backupStatus.js";

// 백업 파일 → 확인 → 현재 데이터 교체. 복원했으면 true (백업 화면, PC 끌어다 놓기 공용)
export function useRestoreBackup() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  const restore = async (file) => {
    try {
      const {backup, exportedAt, counts : c} = inspectBackup(await file.text());
      const ok = window.confirm(
        `${formatDateTime(exportedAt)} 백업\n거래 ${c.transactions}건 · 자산 ${c.assets}개 · 카테고리 ${c.categories}개 · 태그 ${c.tags}개 · 자동 거래 ${c.recurrings}개 · 부동산 ${c.estates}개\n\n`
        + '현재 이 기기의 데이터는 모두 지워지고 백업 내용으로 바뀝니다. 계속할까요?'
      );
      if (!ok) return false;
      setBusy(true);
      await restoreBackup(backup);
      queryClient.invalidateQueries(); // 모든 화면 데이터 다시 조회
      return true;
    } catch (err) {
      alert(getErrorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return {restore, busy};
}
