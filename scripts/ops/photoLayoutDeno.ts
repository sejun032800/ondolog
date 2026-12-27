/** 배치 임시 파일의 진짜 폴더 - Deno에서만 돈다. 필요한 권한: `--allow-env=USERPROFILE,HOME` · 그 폴더의 `--allow-read`와 `--allow-write`. */
import { LAYOUT_FOLDER, type LayoutFolder } from './photoLayout.ts'

export function layoutFolder(): LayoutFolder {
  const path = (): string => {
    // 권한이 없으면 묻는 창을 띄우지 않고 던진다 - 사진 동의가 없는 실행은 이 폴더가 필요 없다
    if ((['USERPROFILE', 'HOME'] as const).some((variable) => Deno.permissions.querySync({ name: 'env', variable }).state !== 'granted')) throw new Error('env')
    const home = Deno.env.get('USERPROFILE')?.trim() || Deno.env.get('HOME')?.trim()
    if (!home) throw new Error('home')
    const dir = [home.replace(/[\\/]+$/, '').replaceAll('\\', '/'), ...LAYOUT_FOLDER].join('/')
    if ((['read', 'write'] as const).some((name) => Deno.permissions.querySync({ name, path: dir }).state !== 'granted')) throw new Error('folder')
    return dir
  }
  return {
    async clear() {
      const dir = path()
      let removed = 0
      try {
        for await (const e of Deno.readDir(dir)) {
          if (!e.isFile || !e.name.endsWith('.json')) continue
          await Deno.remove(`${dir}/${e.name}`)
          removed += 1
        }
      } catch (error) {
        if (!(error instanceof Deno.errors.NotFound)) throw error
      }
      return removed
    },
    async write(name, text) {
      const dir = path()
      await Deno.mkdir(dir, { recursive: true })
      await Deno.writeTextFile(`${dir}/${name}`, text)
    },
  }
}
