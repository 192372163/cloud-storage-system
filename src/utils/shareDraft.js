export function shareDraft(email, name, body) {
  const subject = name.replace(/[\r\n]+/g, ' ') + ' is shared with you';
  const params = new URLSearchParams({ view: 'cm', fs: '1', to: email, su: subject, body });
  return {
    gmail: 'https://mail.google.com/mail/?' + params,
    mail: 'mailto:' + encodeURIComponent(email) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body)
  };
}
