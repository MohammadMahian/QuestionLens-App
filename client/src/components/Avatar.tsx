// Profile picture: the teacher's photo when there is one, otherwise a person icon.
import { UserRound } from 'lucide-react'
import type { User } from '../../../shared/types.ts'
import { BASE } from '../lib/api.ts'
import { cx } from './ui.tsx'

export function Avatar({ user, className, iconClass }: { user: Pick<User, 'id' | 'avatarAt'>; className?: string; iconClass?: string }) {
  if (!user.avatarAt) return <UserRound className={cx('text-slate-500', iconClass)} />
  // the change time is the cache key, so a new picture shows at once
  return <img src={`${BASE}/avatar/${user.id}?v=${user.avatarAt}`} alt="" className={cx('rounded-full object-cover', className)} />
}

/** Crops the middle square of a picture and makes it 256 × 256 JPEG, small enough to send. */
export async function squarePicture(file: File, size = 256): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('not_image')
  const bmp = await createImageBitmap(file)
  const side = Math.min(bmp.width, bmp.height)
  const c = document.createElement('canvas')
  c.width = c.height = size
  const x = c.getContext('2d')!
  x.fillStyle = '#fff'; x.fillRect(0, 0, size, size)
  x.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size)
  bmp.close()
  return c.toDataURL('image/jpeg', 0.85)
}
