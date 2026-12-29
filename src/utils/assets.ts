import heroHospitalImg from '../assets/images/hero_hospital_facade_1798522501210.jpg';
import doctorCardiologyImg from '../assets/images/doctor_cardiology_1798522501796.jpg';
import doctorGeneralImg from '../assets/images/doctor_general_1798522502040.jpg';
import doctorOrthoImg from '../assets/images/doctor_ortho_1798522502137.jpg';

export const HERO_HOSPITAL_IMAGE = heroHospitalImg;

export function getDoctorImage(avatarKey?: string | null): string | null {
  if (avatarKey === 'cardiology') return doctorCardiologyImg;
  if (avatarKey === 'general') return doctorGeneralImg;
  if (avatarKey === 'ortho') return doctorOrthoImg;
  return null;
}
