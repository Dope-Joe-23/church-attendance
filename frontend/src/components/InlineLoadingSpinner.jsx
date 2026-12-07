import React from 'react';
import { AiOutlineLoading3Quarters } from 'react-icons/ai';
import '../styles/loading.css';

const InlineLoadingSpinner = () => (
  <AiOutlineLoading3Quarters className="button-spinner" aria-hidden="true" />
);

export default InlineLoadingSpinner;
