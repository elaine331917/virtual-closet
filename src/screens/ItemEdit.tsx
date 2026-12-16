import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, deleteItem, type Item } from '../db';
import { href, navigate } from '../router';
import { changedFields, itemToTags, tagsToItemFields, type Tags } from '../tags';
import ShapeIcon from '../templates/ShapeIcon';
import TagForm from '../TagForm';
import { Preview } from './PhotoAdd';
import Crown from '../Crown';

/** Edit an item's tags, or delete it. Opened by tapping a tile in the closet. */
export default function ItemEdit({ id }: { id: string }) {
  // null = not found, undefined = still loading
  const item = useLiveQuery(() => db.items.get(id).then((i) => i ?? null), [id]);

  return (
    <>
      <Crown>
        <a className="back" href={href('closet')}>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          Closet
        </a>
        <h1>Edit item</h1>
      </Crown>
      {item === null && (
        <div className="empty">
          <p>This item isn’t in your closet anymore.</p>
          <a className="button primary" href={href('closet')}>
            Back to closet
          </a>
        </div>
      )}
      {item && <Editor item={item} />}
    </>
  );
}

function Editor({ item }: { item: Item }) {
  const [initial] = useState(() => itemToTags(item));
  const [confirming, setConfirming] = useState(false);

  async function save(tags: Tags) {
    const edited = new Set([...item.editedFields, ...changedFields(initial, tags)]);
    await db.items.update(item.id, { ...tagsToItemFields(tags), editedFields: [...edited], updatedAt: Date.now() });
    navigate('closet');
  }

  async function remove() {
    await deleteItem(item);
    navigate('closet');
  }

  return (
    <TagForm
      initial={initial}
      onSave={save}
      top={(tags) => <ItemPicture item={item} color={tags.hex} />}
      footer={
        confirming ? (
          <ConfirmDelete onCancel={() => setConfirming(false)} onDelete={remove} />
        ) : (
          <button type="button" className="button danger-outline" onClick={() => setConfirming(true)}>
            Delete item
          </button>
        )
      }
    />
  );
}

function ConfirmDelete({ onCancel, onDelete }: { onCancel: () => void; onDelete: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // Keep the whole box above the tab bar.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, []);
  return (
    <div ref={ref} className="confirm" role="alertdialog" aria-labelledby="confirm-text">
      <p id="confirm-text">Delete this item? This can’t be undone.</p>
      <div className="row">
        <button type="button" className="button secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="button danger" onClick={onDelete} autoFocus>
          Delete
        </button>
      </div>
    </div>
  );
}

function ItemPicture({ item, color }: { item: Item; color: string }) {
  const photo = useLiveQuery(() => (item.photoId != null ? db.photos.get(item.photoId) : undefined), [item.photoId]);
  if (photo) return <Preview blob={photo.thumb ?? photo.image} />;
  if (item.shape)
    return (
      <div className="shape-preview">
        <ShapeIcon shape={item.shape} color={color} size={140} />
      </div>
    );
  return null;
}
