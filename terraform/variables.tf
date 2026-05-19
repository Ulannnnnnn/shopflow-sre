variable "region" {
  description = "Областной регион для развертывания"
  default     = "us-east-1"
}

variable "instance_type" {
  description = "Тип виртуальной машины"
  default     = "t2.micro"
}

variable "ami_id" {
  description = "ID образа операционной системы (Ubuntu 22.04 для us-east-1)"
  default     = "ami-0c7217cdde317cfec" 
}