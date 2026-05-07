export class TextUtil {
  static splitName(fullName: string) {
    if (!fullName) return { firstName: '', lastName: '' };

    const parts = fullName.trim().split(/\s+/);

    const firstName = parts.shift(); // first word
    const lastName = parts.join(' '); // everything else

    return { firstName, lastName };
  }
}
