import { FiBookmark } from 'react-icons/fi';
import { useSaved } from '../hooks/useSaved';

function SaveButton({ itemType, itemId, label }) {
  const { isSaved, toggleSaved } = useSaved();
  const saved = isSaved(itemType, itemId);

  return (
    <button
      type="button"
      className={`save-btn ${saved ? 'save-btn--active' : ''}`}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${label} from saved` : `Save ${label}`}
      title={saved ? 'Saved' : 'Save for later'}
      onClick={() => toggleSaved(itemType, itemId)}
    >
      <FiBookmark />
    </button>
  );
}

export default SaveButton;
