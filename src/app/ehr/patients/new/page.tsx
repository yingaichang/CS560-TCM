import { NewPatientScreen } from '../../EhrScreens'

export default function EhrNewPatientPage() {
  const today = new Date().toISOString().slice(0, 10)
  return <NewPatientScreen today={today} />
}
