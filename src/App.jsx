import {useEffect} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import AppRouter from './routes/AppRouter';
import {applyRecurrings} from './api/recurringApi.js';

// 앱을 열 때와 다시 화면에 돌아올 때(홈 화면 앱은 며칠씩 켜져 있음) 이번 달까지의 자동 거래를 만든다
function useRecurringApply() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const run = () => {
      applyRecurrings()
        .then((created) => {
          if (created) queryClient.invalidateQueries();
        })
        .catch(() => {}); // 항목별 실패 사유는 설정 > 매월 자동 거래에 표시됨
    };
    run();
    const onVisible = () => {
      if (document.visibilityState === 'visible') run();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [queryClient]);
}

function App() {
  useRecurringApply();
  return <AppRouter />;
}

export default App;
