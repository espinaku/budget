import {useEffect, useRef, useState} from "react";
import {useRestoreBackup} from "../../pages/setting/useRestoreBackup.js";
import Icon from "./Icon.jsx";

const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');

// PC: 백업 파일을 창 아무 곳에나 끌어다 놓으면 불러온다
function BackupDropZone() {
  const [over, setOver] = useState(false);
  const {restore} = useRestoreBackup();
  const restoreRef = useRef(restore);
  useEffect(() => {
    restoreRef.current = restore;
  });

  useEffect(() => {
    const onOver = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); // 브라우저가 파일을 열어 버리지 않게
      setOver(true);
    };
    const onLeave = (e) => {
      if (!e.relatedTarget) setOver(false); // 창 밖으로 나감
    };
    const onDrop = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setOver(false);
      const file = e.dataTransfer.files[0];
      if (file) restoreRef.current(file);
    };
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  if (!over) return null;
  return (
    <div className="drop-zone">
      <div className="drop-zone-box"><Icon name="save" size={32}/>백업 파일을 놓으면 불러옵니다</div>
    </div>
  );
}

export default BackupDropZone;
