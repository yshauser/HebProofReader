import { useId } from "react";
import { MAX_PROFILE_NAME_LENGTH } from "./profile";

interface ProfilePanelProps {
  name: string;
  onNameChange: (name: string) => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onReset: () => void;
}

/** Export/import of the rule configuration as a JSON file. Nothing is stored in the browser. */
export function ProfilePanel({ name, onNameChange, onExport, onImport, onReset }: ProfilePanelProps) {
  const nameId = useId();
  const fileId = useId();
  return (
    <details className="panel profile-panel">
      <summary>פרופיל חוקים (ייבוא וייצוא)</summary>
      <p className="hint">הפרופיל כולל את הגדרות החוקים והאפשרויות שלהם, כולל מילונים ומינוח ארגוני, ואינו כולל טקסט ממסמך. ההגדרות אינן נשמרות בדפדפן.</p>
      <div className="profile-panel__row">
        <label htmlFor={nameId}>שם הפרופיל</label>
        <input id={nameId} type="text" maxLength={MAX_PROFILE_NAME_LENGTH} value={name} onChange={(event) => onNameChange(event.target.value)} />
      </div>
      <div className="profile-panel__row">
        <button type="button" onClick={onExport}>
          ייצוא פרופיל
        </button>
        <div className="file-picker">
          <input
            id={fileId}
            type="file"
            className="file-picker__input"
            accept=".json,application/json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) onImport(file);
            }}
          />
          <label htmlFor={fileId} className="file-picker__label">
            ייבוא פרופיל
          </label>
        </div>
        <button type="button" onClick={onReset}>
          איפוס לברירת מחדל
        </button>
      </div>
    </details>
  );
}
