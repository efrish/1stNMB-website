export function checkHoneypot(formElement: HTMLFormElement | null, reactHoneypotValue: string | undefined): boolean {
  if (!formElement) return Boolean(reactHoneypotValue);
  
  const formData = new FormData(formElement);
  const websiteVal = formData.get("website");
  return Boolean(reactHoneypotValue || (typeof websiteVal === "string" && websiteVal.trim() !== ""));
}

export function manageFocus(
  isSubmitted: boolean, 
  submitError: { message: string } | null, 
  successElement: HTMLElement | null, 
  errorElement: HTMLElement | null
) {
  if (isSubmitted && successElement) {
    successElement.focus();
    return "success-focus";
  } else if (submitError && errorElement) {
    errorElement.focus();
    return "error-focus";
  }
  return "no-focus";
}