import { OnboardingWizard } from "../OnboardingWizard";

export default function OnboardingWizardExample() {
  const handleComplete = (data: any) => {
    console.log("Onboarding completed with data:", data);
    alert("Onboarding completed! Check console for data.");
  };

  return <OnboardingWizard onComplete={handleComplete} />;
}