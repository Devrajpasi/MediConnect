export const publicUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  image: user.image,
  phone: user.phone,
  address: user.address,
  gender: user.gender,
  dob: user.dob,
  isActive: user.isActive
})
