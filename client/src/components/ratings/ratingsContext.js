import { createContext, useContext } from 'react';

export const RatingsContext = createContext(null);

// Null outside a provider: rating controls then render nothing (e.g. in the trip editor).
export const useRatings = () => useContext(RatingsContext);
