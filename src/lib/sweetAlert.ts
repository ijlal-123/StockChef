import Swal from 'sweetalert2';

const isDarkTheme = () => document.documentElement.dataset.theme === 'dark';

const getAlertTheme = () => {
  if (isDarkTheme()) {
    return {
      background: '#241B17',
      text: '#F7EFE5',
      mutedText: '#C8B8A8',
      border: '#46372F',
      primary: '#7FAE86',
      primaryStrong: '#92C99A',
      success: '#7BC98A',
      warning: '#E6B450',
      danger: '#F07A67',
      shadow: '0 18px 45px rgba(0, 0, 0, 0.45)',
    };
  }

  return {
    background: '#FFFDF8',
    text: '#2A2520',
    mutedText: '#6F655C',
    border: '#E8DED1',
    primary: '#4F7D5A',
    primaryStrong: '#3F6649',
    success: '#2F8A4C',
    warning: '#D99A2B',
    danger: '#C2412D',
    shadow: '0 18px 45px rgba(42, 37, 32, 0.14)',
  };
};

const themedPopup = (tone: 'primary' | 'success' | 'warning' | 'danger' = 'primary') => {
  const theme = getAlertTheme();
  const iconColor = tone === 'success'
    ? theme.success
    : tone === 'warning'
      ? theme.warning
      : tone === 'danger'
        ? theme.danger
        : theme.primary;

  return {
    theme,
    iconColor,
    popup: `background: ${theme.background}; color: ${theme.text}; border: 1px solid ${theme.border}; box-shadow: ${theme.shadow};`,
  };
};

// Custom SweetAlert2 configurations that match the system design
export const swalConfig = {
  // Success toast
  success: (message: string) => {
    const { theme, iconColor, popup } = themedPopup('success');
    return Swal.fire({
      icon: 'success',
      title: 'Success!',
      text: message,
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer: 3000,
      timerProgressBar: true,
      background: theme.background,
      color: theme.text,
      iconColor,
      customClass: {
        popup: 'rounded-2xl shadow-lg border border-green-100 backdrop-blur-sm',
        title: 'font-semibold text-base',
        htmlContainer: 'text-sm',
        timerProgressBar: 'bg-gradient-to-r from-green-400 to-green-600'
      },
      didRender: (popupEl) => {
        popupEl.style.cssText += popup;
        const title = popupEl.querySelector('.swal2-title') as HTMLElement | null;
        const content = popupEl.querySelector('.swal2-html-container') as HTMLElement | null;
        if (title) title.style.color = theme.success;
        if (content) content.style.color = theme.mutedText;
      },
      didOpen: (toast) => {
        toast.addEventListener('mouseenter', Swal.stopTimer);
        toast.addEventListener('mouseleave', Swal.resumeTimer);
      }
    });
  },

  // Error toast
  error: (message: string) => {
    const { theme, iconColor, popup } = themedPopup('danger');
    return Swal.fire({
      icon: 'error',
      title: 'Error!',
      text: message,
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer: 4000,
      timerProgressBar: true,
      background: theme.background,
      color: theme.text,
      iconColor,
      customClass: {
        popup: 'rounded-2xl shadow-lg border border-red-100 backdrop-blur-sm',
        title: 'font-semibold text-base',
        htmlContainer: 'text-sm',
        timerProgressBar: 'bg-gradient-to-r from-red-400 to-red-600'
      },
      didRender: (popupEl) => {
        popupEl.style.cssText += popup;
        const title = popupEl.querySelector('.swal2-title') as HTMLElement | null;
        const content = popupEl.querySelector('.swal2-html-container') as HTMLElement | null;
        if (title) title.style.color = theme.danger;
        if (content) content.style.color = theme.mutedText;
      },
      didOpen: (toast) => {
        toast.addEventListener('mouseenter', Swal.stopTimer);
        toast.addEventListener('mouseleave', Swal.resumeTimer);
      }
    });
  },

  // Warning toast
  warning: (message: string) => {
    const { theme, iconColor, popup } = themedPopup('warning');
    return Swal.fire({
      icon: 'warning',
      title: 'Warning!',
      text: message,
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer: 3500,
      timerProgressBar: true,
      background: theme.background,
      color: theme.text,
      iconColor,
      customClass: {
        popup: 'rounded-2xl shadow-lg border border-yellow-100 backdrop-blur-sm',
        title: 'font-semibold text-base',
        htmlContainer: 'text-sm',
        timerProgressBar: 'bg-gradient-to-r from-yellow-400 to-yellow-600'
      },
      didRender: (popupEl) => {
        popupEl.style.cssText += popup;
        const title = popupEl.querySelector('.swal2-title') as HTMLElement | null;
        const content = popupEl.querySelector('.swal2-html-container') as HTMLElement | null;
        if (title) title.style.color = theme.warning;
        if (content) content.style.color = theme.mutedText;
      },
      didOpen: (toast) => {
        toast.addEventListener('mouseenter', Swal.stopTimer);
        toast.addEventListener('mouseleave', Swal.resumeTimer);
      }
    });
  },

  // Info toast
  info: (message: string) => {
    const { theme, iconColor, popup } = themedPopup('primary');
    return Swal.fire({
      icon: 'info',
      title: 'Info',
      text: message,
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer: 3000,
      timerProgressBar: true,
      background: theme.background,
      color: theme.text,
      iconColor,
      customClass: {
        popup: 'rounded-2xl shadow-lg border border-blue-100 backdrop-blur-sm',
        title: 'font-semibold text-base',
        htmlContainer: 'text-sm',
        timerProgressBar: 'bg-gradient-to-r from-blue-400 to-blue-600'
      },
      didRender: (popupEl) => {
        popupEl.style.cssText += popup;
        const title = popupEl.querySelector('.swal2-title') as HTMLElement | null;
        const content = popupEl.querySelector('.swal2-html-container') as HTMLElement | null;
        if (title) title.style.color = theme.primary;
        if (content) content.style.color = theme.mutedText;
      },
      didOpen: (toast) => {
        toast.addEventListener('mouseenter', Swal.stopTimer);
        toast.addEventListener('mouseleave', Swal.resumeTimer);
      }
    });
  },

  // Confirmation dialog
  confirm: (title: string, text: string, confirmText: string = 'Yes, delete it!') => {
    const { theme, iconColor, popup } = themedPopup('warning');
    return Swal.fire({
      title,
      text,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: theme.primary,
      cancelButtonColor: theme.mutedText,
      confirmButtonText: confirmText,
      cancelButtonText: 'Cancel',
      background: theme.background,
      color: theme.text,
      iconColor,
      customClass: {
        popup: 'rounded-3xl shadow-2xl border border-gray-100',
        title: 'font-bold text-xl mb-2',
        htmlContainer: 'text-base',
        confirmButton: 'bg-blue-600 hover:bg-blue-700 text-white font-medium py-3 px-6 rounded-xl shadow-sm hover:shadow-md transition-all duration-200 mr-3',
        cancelButton: 'bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium py-3 px-6 rounded-xl transition-all duration-200',
        actions: 'gap-3 mt-6'
      },
      didRender: (popupEl) => {
        popupEl.style.cssText += popup;
        const content = popupEl.querySelector('.swal2-html-container') as HTMLElement | null;
        if (content) content.style.color = theme.mutedText;
      },
      buttonsStyling: false
    });
  },

  // Delete confirmation
  deleteConfirm: (itemName: string) => {
    const { theme, iconColor, popup } = themedPopup('warning');
    return Swal.fire({
      title: 'Are you sure?',
      text: `You won't be able to revert this! The ${itemName} will be permanently deleted.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: theme.danger,
      cancelButtonColor: theme.mutedText,
      confirmButtonText: 'Yes, delete it!',
      cancelButtonText: 'Cancel',
      background: theme.background,
      color: theme.text,
      iconColor,
      customClass: {
        popup: 'rounded-3xl shadow-2xl border border-gray-100',
        title: 'font-bold text-xl mb-2',
        htmlContainer: 'text-base',
        confirmButton: 'bg-red-600 hover:bg-red-700 text-white font-medium py-3 px-6 rounded-xl shadow-sm hover:shadow-md transition-all duration-200 mr-3',
        cancelButton: 'bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium py-3 px-6 rounded-xl transition-all duration-200',
        actions: 'gap-3 mt-6'
      },
      didRender: (popupEl) => {
        popupEl.style.cssText += popup;
        const content = popupEl.querySelector('.swal2-html-container') as HTMLElement | null;
        if (content) content.style.color = theme.mutedText;
      },
      buttonsStyling: false
    });
  },

  // Loading modal
  loading: (title: string = 'Processing...') => {
    const { theme, popup } = themedPopup('primary');
    return Swal.fire({
      title,
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      background: theme.background,
      color: theme.text,
      customClass: {
        popup: 'rounded-3xl shadow-2xl border border-gray-100',
        title: 'font-semibold text-lg',
        loader: 'border-blue-500'
      },
      didRender: (popupEl) => {
        popupEl.style.cssText += popup;
        const loader = popupEl.querySelector('.swal2-loader') as HTMLElement | null;
        if (loader) loader.style.borderColor = `${theme.primary} transparent ${theme.primary} transparent`;
      },
      didOpen: () => {
        Swal.showLoading();
      }
    });
  },

  // Loading toast
  loadingToast: (message: string = 'Processing...') => {
    const { theme, popup } = themedPopup('primary');
    return Swal.fire({
      title: message,
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      allowOutsideClick: false,
      allowEscapeKey: false,
      timer: undefined,
      background: theme.background,
      color: theme.text,
      customClass: {
        popup: 'rounded-2xl shadow-lg border border-blue-100 backdrop-blur-sm',
        title: 'font-semibold text-base',
        loader: 'border-blue-500'
      },
      didRender: (popupEl) => {
        popupEl.style.cssText += popup;
        const titleEl = popupEl.querySelector('.swal2-title') as HTMLElement | null;
        const loader = popupEl.querySelector('.swal2-loader') as HTMLElement | null;
        if (titleEl) titleEl.style.color = theme.primary;
        if (loader) loader.style.borderColor = `${theme.primary} transparent ${theme.primary} transparent`;
      },
      didOpen: () => {
        Swal.showLoading();
      }
    });
  },

  // Close loading
  close: () => {
    Swal.close();
  },

  // Input dialog
  input: (title: string, placeholder: string, inputType: 'text' | 'email' | 'password' | 'number' = 'text') => {
    const { theme, popup } = themedPopup('primary');
    return Swal.fire({
      title,
      input: inputType,
      inputPlaceholder: placeholder,
      showCancelButton: true,
      confirmButtonColor: theme.primary,
      cancelButtonColor: theme.mutedText,
      confirmButtonText: 'Submit',
      cancelButtonText: 'Cancel',
      background: theme.background,
      color: theme.text,
      customClass: {
        popup: 'rounded-3xl shadow-2xl border border-gray-100',
        title: 'font-bold text-xl mb-4',
        input: 'w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 bg-white',
        confirmButton: 'bg-blue-600 hover:bg-blue-700 text-white font-medium py-3 px-6 rounded-xl shadow-sm hover:shadow-md transition-all duration-200 mr-3',
        cancelButton: 'bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium py-3 px-6 rounded-xl transition-all duration-200',
        actions: 'gap-3 mt-6'
      },
      didRender: (popupEl) => {
        popupEl.style.cssText += popup;
      },
      buttonsStyling: false,
      inputValidator: (value) => {
        if (!value) {
          return 'Please enter a value!';
        }
      }
    });
  }
};

export default swalConfig;
