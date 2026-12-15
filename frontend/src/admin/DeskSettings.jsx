import { DisplaySection, PasswordSection, SessionsSection, ThemeSection } from '../components/AccountSettings'
import { TwoStepSection } from './TwoStep'

export default function DeskSettings({ user }) {
  return (
    <div className="desk-settings">
      <div className="desk-settings-col">
        <TwoStepSection />
        <SessionsSection />
      </div>
      <div className="desk-settings-col">
        <PasswordSection user={user} />
        <ThemeSection />
        <DisplaySection />
      </div>
    </div>
  )
}
