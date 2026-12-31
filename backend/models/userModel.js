import mongoose from 'mongoose'

const addressSchema = new mongoose.Schema({
    line1:{type:String,trim:true,default:''},
    line2:{type:String,trim:true,default:''},
    city:{type:String,trim:true,default:''},
    state:{type:String,trim:true,default:''},
    pincode:{type:String,trim:true,default:''}
},{_id:false})

const userSchema=new mongoose.Schema({
     
    name:{
        type:String,
        required:true,
    },
    email:{
        type:String,
        required:true,
        unique:true,
        lowercase:true,
        trim:true,
        index:true,
        match:[/^[^\s@]+@[^\s@]+\.[^\s@]+$/,'Please enter a valid email address']
    },
    password:{
        type:String,
        required:true,
        select:false,
        minlength:8
    },
    role:{
        type:String,
        enum:['patient','doctor','admin'],
        default:'patient',
        index:true
    },
    isActive:{
        type:Boolean,
        default:true
    },
    image:{
        type:String,
        default:'',
    },
   
    address:{
        type:addressSchema,
        default:()=>({})
    },
    gender:{
        type:String,
        enum:['Not Selected','Male','Female','Other'],
        default:'Not Selected'
    }
    ,
    dob:{
        type:String,
        default:"Not Selected"
    },
    phone:{
        type:String,
        default:'000000000'

    }
    

},{timestamps:true,minimize:false})

const userModel=mongoose.models.user || mongoose.model('user',userSchema)

export default userModel