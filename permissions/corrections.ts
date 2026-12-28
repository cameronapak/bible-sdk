export function correctionLinks(subject: string, file: string) {
  const repo = "https://github.com/cameronapak/bible-sdk";
  const draft = new URLSearchParams({
    title: `Permissions correction: ${subject}`,
    body: `Source: ${subject}\nProvider and edition:\n\nWhat looks wrong?\n\nWhat should it say?\n\nPublic link to the relevant terms or catalog:\n\nPlease omit keys, private agreements and project details.`,
  });
  return { report: `${repo}/issues/new?${draft}`, contribute: `${repo}/blob/main/${file}` };
}
