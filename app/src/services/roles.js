export const ROLES = {
  HOSPITAL_ADMIN: 'hospital_admin',
  AMBULANCE_OPERATOR: 'ambulance_operator',
  DISPATCHER: 'dispatcher',
}

export const roleLabel = {
  hospital_admin: 'Hospital Admin',
  ambulance_operator: 'Ambulance Operator',
  dispatcher: 'Control Room',
}

// Login korar por prottek role kothay jabe
export const roleHome = {
  hospital_admin: '/manage/hospital',
  ambulance_operator: '/manage/ambulance',
  dispatcher: '/incidents',
}