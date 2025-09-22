import { OnboardingWizard } from "@/components/OnboardingWizard";

export default function Onboarding() {
  const handleComplete = (data: any) => {
    console.log("Onboarding completed with data:", data);
    alert("Onboarding completed! Check console for data.");
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <OnboardingWizard onComplete={handleComplete} />
    </div>
  );
}