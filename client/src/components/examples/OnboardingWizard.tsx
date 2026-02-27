import { OnboardingWizard } from "../OnboardingWizard";

export default function OnboardingWizardExample() {
  const handleComplete = () => {
    console.log("Onboarding completed");
    alert("Onboarding completed!");
  };

  return <OnboardingWizard onComplete={handleComplete} />;
}
