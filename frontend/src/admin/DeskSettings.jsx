import { DisplaySection, PasswordSection, SessionsSection, ThemeSection } from '../components/AccountSettings'
import { TwoStepSection } from './TwoStep'

export default function DeskSettings({ user }) {
  return (
    <div className="desk-settings">
      <h2 className="console-h2"><span>01</span> Sign-in and security</h2>
      <TwoStepSection />
      <PasswordSection user={user} />
      <SessionsSection />
      <h2 className="console-h2"><span>02</span> Appearance</h2>
      <ThemeSection />
      <DisplaySection />
    </div>
  )
}
