import { useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Item } from './db';
import ShapeIcon from './templates/ShapeIcon';

/** An item's picture: its photo thumbnail, or its template drawing in its color. Sized by CSS. */
export default function ItemArt({ item }: { item: Item }) {
  return (
    <span className="art">
      {item.photoId != null ? (
        <PhotoArt photoId={item.photoId} />
      ) : item.shape ? (
        <ShapeIcon shape={item.shape} color={item.color ?? '#e6dfe3'} size={100} />
      ) : null}
    </span>
  );
}

function PhotoArt({ photoId }: { photoId: number }) {
  const photo = useLiveQuery(() => db.photos.get(photoId), [photoId]);
  const url = useMemo(() => (photo ? URL.createObjectURL(photo.thumb ?? photo.image) : null), [photo]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  return url ? <img src={url} alt="" /> : null;
}
