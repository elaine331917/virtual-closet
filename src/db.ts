import Dexie, { type EntityTable } from 'dexie';

export interface Photo {
  id: number;
  image: Blob;
  createdAt: number;
}

export const db = new Dexie('virtual-closet') as Dexie & {
  photos: EntityTable<Photo, 'id'>;
};

db.version(1).stores({ photos: '++id, createdAt' });
