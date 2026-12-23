/**
 * Indian Equity Market (NSE/BSE) trading hours helper (IST = UTC+5:30).
 * Regular session: Monday - Friday, 09:15 to 15:30 IST.
 */
function getIstParts(date = new Date()) {
  const utcMs = date.getTime() + date.getTimezoneOffset() * 60000;
  const istDate = new Date(utcMs + 5.5 * 60 * 60000);
  return {
    day: istDate.getDay(), // 0 = Sun, 6 = Sat
    hour: istDate.getHours(),
    minute: istDate.getMinutes(),
    minutesSinceMidnight: istDate.getHours() * 60 + istDate.getMinutes(),
    isoIst: istDate.toISOString().replace('Z', '+05:30')
  };
}

function getIndianMarketStatus(date = new Date()) {
  const { day, minutesSinceMidnight, isoIst } = getIstParts(date);
  const isWeekday = day >= 1 && day <= 5;
  const preOpenStart = 9 * 60; // 09:00
  const openStart = 9 * 60 + 15; // 09:15
  const closeEnd = 15 * 60 + 30; // 15:30

  if (isWeekday && minutesSinceMidnight >= openStart && minutesSinceMidnight <= closeEnd) {
    return {
      isOpen: true,
      session: 'REGULAR',
      label: 'Market Open (IST)',
      exchange: 'NSE / BSE',
      istTime: isoIst
    };
  }
  if (isWeekday && minutesSinceMidnight >= preOpenStart && minutesSinceMidnight < openStart) {
    return {
      isOpen: false,
      session: 'PRE_OPEN',
      label: 'Pre-Open Session (09:00–09:15 IST)',
      exchange: 'NSE / BSE',
      istTime: isoIst
    };
  }
  return {
    isOpen: false,
    session: 'CLOSED',
    label: isWeekday ? 'Market Closed (After Hours)' : 'Market Closed (Weekend)',
    exchange: 'NSE / BSE',
    istTime: isoIst
  };
}

function isIndianMarketOpen(date = new Date()) {
  return getIndianMarketStatus(date).isOpen;
}

module.exports = {
  getIstParts,
  getIndianMarketStatus,
  isIndianMarketOpen
};
