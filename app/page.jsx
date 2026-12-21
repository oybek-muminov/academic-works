import HomeClient from './components/HomeClient'
import { fetchPublicWorks } from './lib/publicWorks'

export const dynamic = 'force-dynamic'

export default async function Home() {
  const { works, failed } = await fetchPublicWorks()
  return <HomeClient works={works} initialError={failed} />
}
